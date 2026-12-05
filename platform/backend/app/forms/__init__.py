"""Forms of 1C from the EDT project on disk, shared by the plugins (Aftertime 1.107.0): ``formfile`` reads a ``Form.form``
as EDT does (tree, attributes, commands, property panel, the data length of the fields for the layouter of EDT),
``project.load_form`` finds a form by its FQN with its owner. The look is drawn by ``frontend/src/forms`` (FormCanvas)."""

from .formfile import FormFile, FormFileError
from .project import FormNotFound, load_form

__all__ = ["FormFile", "FormFileError", "FormNotFound", "load_form"]
